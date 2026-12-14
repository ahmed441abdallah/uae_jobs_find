import { EmploymentType, ExperienceLevel, JobCategory } from '@prisma/client';

/** Role keywords per category — used for provider queries and classification. */
export const CATEGORY_KEYWORDS: Record<JobCategory, string[]> = {
  [JobCategory.TECH]: [
    'Software Developer',
    'Frontend Developer',
    'Backend Developer',
    'Full Stack Developer',
    'Web Developer',
    'IT Support',
    'Help Desk',
  ],
  [JobCategory.SALES]: [
    'Sales Executive',
    'Sales Representative',
    'Business Development Executive',
    'Account Manager',
    'Retail Sales',
    'Telesales',
    'Sales Coordinator',
  ],
  [JobCategory.CUSTOMER_SERVICE]: [
    'Customer Service Representative',
    'Customer Support Agent',
    'Client Relations',
    'Customer Care',
    'Front Desk',
    'Receptionist',
  ],
  [JobCategory.CALL_CENTER]: [
    'Call Center Agent',
    'Contact Center Agent',
    'Telecaller',
    'Call Center Representative',
    'Telesales Agent',
    'Customer Care Agent',
  ],
};

export const CATEGORY_LABELS: Record<JobCategory, string> = {
  [JobCategory.TECH]: '💻 Tech Jobs',
  [JobCategory.SALES]: '💼 Sales Jobs',
  [JobCategory.CUSTOMER_SERVICE]: '🎧 Customer Service Jobs',
  [JobCategory.CALL_CENTER]: '☎️ Call Center Jobs',
};

export const UAE_CITIES = [
  'Dubai',
  'Abu Dhabi',
  'Sharjah',
  'Ajman',
  'Ras Al Khaimah',
  'Fujairah',
  'Umm Al Quwain',
  'Remote',
] as const;

export type UaeCity = (typeof UAE_CITIES)[number];

export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  [ExperienceLevel.FRESHER]: 'Fresher',
  [ExperienceLevel.ONE_TO_THREE]: '1–3 years',
  [ExperienceLevel.THREE_PLUS]: '3+ years',
};

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  [EmploymentType.FULL_TIME]: 'Full-time',
  [EmploymentType.PART_TIME]: 'Part-time',
  [EmploymentType.CONTRACT]: 'Contract',
  [EmploymentType.REMOTE]: 'Remote',
};

/** Date-posted filter windows offered to users, in days. */
export const POSTED_WITHIN_OPTIONS = [1, 3, 7] as const;

/**
 * Classify a raw job title into one of the four categories by matching the
 * role keywords (longest keyword wins so "Telesales Agent" lands in
 * CALL_CENTER rather than SALES). Returns null when nothing matches.
 */
export function classifyTitle(
  title: string,
): { category: JobCategory; roleKeyword: string } | null {
  const normalized = title.toLowerCase();
  let best: { category: JobCategory; roleKeyword: string } | null = null;

  for (const category of Object.values(JobCategory)) {
    for (const keyword of CATEGORY_KEYWORDS[category]) {
      if (normalized.includes(keyword.toLowerCase())) {
        if (!best || keyword.length > best.roleKeyword.length) {
          best = { category, roleKeyword: keyword };
        }
      }
    }
  }
  return best;
}

/** Map free-text experience (e.g. "2-4 years", "Fresher") to a level. */
export function parseExperienceLevel(
  text: string | null | undefined,
): ExperienceLevel | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (/fresher|entry|no experience|0\s*-?\s*1/.test(t)) {
    return ExperienceLevel.FRESHER;
  }
  const numbers = t.match(/\d+/g)?.map(Number) ?? [];
  if (numbers.length === 0) return null;
  const min = Math.min(...numbers);
  if (min >= 3) return ExperienceLevel.THREE_PLUS;
  if (min >= 1) return ExperienceLevel.ONE_TO_THREE;
  return ExperienceLevel.FRESHER;
}

/** Map free-text employment type to the enum. */
export function parseEmploymentType(
  text: string | null | undefined,
): EmploymentType | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (t.includes('remote')) return EmploymentType.REMOTE;
  if (t.includes('part')) return EmploymentType.PART_TIME;
  if (t.includes('contract') || t.includes('temporary')) {
    return EmploymentType.CONTRACT;
  }
  if (t.includes('full')) return EmploymentType.FULL_TIME;
  return null;
}

/** Normalize a raw location string to a known UAE city (or "Remote"). */
export function normalizeCity(
  raw: string | null | undefined,
): { city: string; isRemote: boolean } {
  const t = (raw ?? '').toLowerCase();
  const isRemote = t.includes('remote');
  for (const city of UAE_CITIES) {
    if (city !== 'Remote' && t.includes(city.toLowerCase())) {
      return { city, isRemote };
    }
  }
  if (isRemote) return { city: 'Remote', isRemote: true };
  // Unknown UAE location: keep the raw text trimmed, defaulting to Dubai
  // only when nothing usable was provided.
  const cleaned = (raw ?? '').replace(/,?\s*(uae|united arab emirates)\s*$/i, '').trim();
  return { city: cleaned || 'Dubai', isRemote };
}
