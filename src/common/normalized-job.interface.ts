import {
  EmploymentType,
  ExperienceLevel,
  JobCategory,
  JobSourceName,
} from '@prisma/client';

/**
 * Unified job structure every provider adapter must produce.
 * Providers translate their platform-specific payloads into this shape;
 * the rest of the system (storage, dedupe, matching, bot) only ever
 * deals with NormalizedJob.
 */
export interface NormalizedJob {
  title: string;
  company: string;
  category: JobCategory;
  roleKeyword: string | null;
  city: string;
  isRemote: boolean;
  experienceLevel: ExperienceLevel | null;
  experienceText: string | null;
  employmentType: EmploymentType | null;
  /** AED per month, when the source publishes a salary. */
  salaryMin: number | null;
  salaryMax: number | null;
  salaryText: string | null;
  description: string | null;
  /** Original application link on the source platform. */
  applyUrl: string;
  source: JobSourceName;
  sourceJobId: string | null;
  postedAt: Date;
  expiresAt: Date | null;
}
