import {
  EmploymentType,
  ExperienceLevel,
  JobCategory,
} from '@prisma/client';
import {
  MatchableJob,
  MatchCriteria,
  byFreshness,
  freshnessBucket,
  matchesCriteria,
} from './matching';

const NOW = new Date('2026-12-14T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600000);
const daysAgo = (d: number) => hoursAgo(d * 24);

function makeJob(overrides: Partial<MatchableJob> = {}): MatchableJob {
  return {
    title: 'Frontend Developer',
    category: JobCategory.TECH,
    city: 'Dubai',
    isRemote: false,
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 6000,
    salaryMax: 8000,
    postedAt: hoursAgo(5),
    expiresAt: null,
    isActive: true,
    ...overrides,
  };
}

function makeCriteria(overrides: Partial<MatchCriteria> = {}): MatchCriteria {
  return {
    category: JobCategory.TECH,
    keywords: [],
    city: 'Dubai',
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    employmentType: EmploymentType.FULL_TIME,
    minSalary: 5000,
    maxSalary: 10000,
    postedWithinDays: 7,
    ...overrides,
  };
}

describe('alert matching', () => {
  it('matches when every criterion aligns', () => {
    expect(matchesCriteria(makeJob(), makeCriteria(), NOW)).toBe(true);
  });

  it('rejects a different category', () => {
    expect(
      matchesCriteria(
        makeJob({ category: JobCategory.SALES }),
        makeCriteria(),
        NOW,
      ),
    ).toBe(false);
  });

  it('rejects a different city, but null city means all UAE', () => {
    expect(
      matchesCriteria(makeJob({ city: 'Sharjah' }), makeCriteria(), NOW),
    ).toBe(false);
    expect(
      matchesCriteria(
        makeJob({ city: 'Sharjah' }),
        makeCriteria({ city: null }),
        NOW,
      ),
    ).toBe(true);
  });

  it('matches Remote criteria against remote jobs in any city', () => {
    expect(
      matchesCriteria(
        makeJob({ city: 'Abu Dhabi', isRemote: true }),
        makeCriteria({ city: 'Remote' }),
        NOW,
      ),
    ).toBe(true);
    expect(
      matchesCriteria(
        makeJob({ city: 'Abu Dhabi', isRemote: false }),
        makeCriteria({ city: 'Remote' }),
        NOW,
      ),
    ).toBe(false);
  });

  it('rejects mismatched experience and employment type', () => {
    expect(
      matchesCriteria(
        makeJob({ experienceLevel: ExperienceLevel.THREE_PLUS }),
        makeCriteria(),
        NOW,
      ),
    ).toBe(false);
    expect(
      matchesCriteria(
        makeJob({ employmentType: EmploymentType.PART_TIME }),
        makeCriteria(),
        NOW,
      ),
    ).toBe(false);
  });

  it('still matches when the job omits experience/type (unknown)', () => {
    expect(
      matchesCriteria(
        makeJob({ experienceLevel: null, employmentType: null }),
        makeCriteria(),
        NOW,
      ),
    ).toBe(true);
  });

  it('applies salary range overlap', () => {
    // Job 6000-8000 vs wanted 9000-12000: no overlap.
    expect(
      matchesCriteria(
        makeJob(),
        makeCriteria({ minSalary: 9000, maxSalary: 12000 }),
        NOW,
      ),
    ).toBe(false);
    // Job 6000-8000 vs wanted 7000-9000: overlaps.
    expect(
      matchesCriteria(
        makeJob(),
        makeCriteria({ minSalary: 7000, maxSalary: 9000 }),
        NOW,
      ),
    ).toBe(true);
    // Job with no published salary is not filtered out.
    expect(
      matchesCriteria(
        makeJob({ salaryMin: null, salaryMax: null }),
        makeCriteria({ minSalary: 20000, maxSalary: null }),
        NOW,
      ),
    ).toBe(true);
  });

  it('enforces the posted-within window', () => {
    expect(
      matchesCriteria(
        makeJob({ postedAt: daysAgo(2) }),
        makeCriteria({ postedWithinDays: 1 }),
        NOW,
      ),
    ).toBe(false);
    expect(
      matchesCriteria(
        makeJob({ postedAt: daysAgo(2) }),
        makeCriteria({ postedWithinDays: 3 }),
        NOW,
      ),
    ).toBe(true);
    expect(
      matchesCriteria(
        makeJob({ postedAt: daysAgo(8) }),
        makeCriteria({ postedWithinDays: 7 }),
        NOW,
      ),
    ).toBe(false);
  });

  it('never matches expired or inactive jobs', () => {
    expect(
      matchesCriteria(makeJob({ isActive: false }), makeCriteria(), NOW),
    ).toBe(false);
    expect(
      matchesCriteria(
        makeJob({ expiresAt: hoursAgo(1) }),
        makeCriteria(),
        NOW,
      ),
    ).toBe(false);
  });

  it('matches keywords against the title when provided', () => {
    expect(
      matchesCriteria(
        makeJob({ title: 'Senior React Frontend Developer' }),
        makeCriteria({ keywords: ['react'] }),
        NOW,
      ),
    ).toBe(true);
    expect(
      matchesCriteria(
        makeJob({ title: 'Backend Developer' }),
        makeCriteria({ keywords: ['react', 'vue'] }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe('freshness priority', () => {
  it('buckets 24h < 3d < 7d < older', () => {
    expect(freshnessBucket(hoursAgo(2), NOW)).toBe(0);
    expect(freshnessBucket(daysAgo(2), NOW)).toBe(1);
    expect(freshnessBucket(daysAgo(5), NOW)).toBe(2);
    expect(freshnessBucket(daysAgo(10), NOW)).toBe(3);
  });

  it('sorts freshest first', () => {
    const jobs = [
      { postedAt: daysAgo(6) },
      { postedAt: hoursAgo(3) },
      { postedAt: daysAgo(2) },
      { postedAt: hoursAgo(20) },
    ];
    const sorted = [...jobs].sort((a, b) => byFreshness(a, b, NOW));
    expect(sorted.map((j) => j.postedAt)).toEqual([
      hoursAgo(3),
      hoursAgo(20),
      daysAgo(2),
      daysAgo(6),
    ]);
  });
});
