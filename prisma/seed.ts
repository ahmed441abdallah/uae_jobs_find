/**
 * Seed data: job_sources rows, realistic sample UAE jobs across all four
 * categories and several cities, plus a demo user with an active alert
 * so the bot is demoable immediately after `npm run prisma:seed`.
 *
 * Sample jobs are clearly marked with example.com apply URLs — replace
 * them by configuring real provider APIs (see README).
 */
import {
  AlertStatus,
  EmploymentType,
  ExperienceLevel,
  JobCategory,
  JobSourceName,
  PrismaClient,
  SourceStatus,
} from '@prisma/client';
import { jobFingerprint } from '../src/common/fingerprint';

const prisma = new PrismaClient();

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000);
const daysAgo = (d: number) => hoursAgo(d * 24);

interface SeedJob {
  title: string;
  company: string;
  category: JobCategory;
  roleKeyword: string;
  city: string;
  isRemote?: boolean;
  experienceLevel: ExperienceLevel;
  experienceText: string;
  employmentType: EmploymentType;
  salaryMin?: number;
  salaryMax?: number;
  source: JobSourceName;
  postedAt: Date;
  description: string;
}

const SAMPLE_JOBS: SeedJob[] = [
  // --- Technology / IT ---
  {
    title: 'Frontend Developer (React / Next.js)',
    company: 'Desert Digital LLC',
    category: JobCategory.TECH,
    roleKeyword: 'Frontend Developer',
    city: 'Dubai',
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '1-3 years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 7000,
    salaryMax: 10000,
    source: JobSourceName.LINKEDIN,
    postedAt: hoursAgo(4),
    description: 'Build customer-facing web apps with React, Next.js and TypeScript.',
  },
  {
    title: 'Full Stack Developer',
    company: 'Falcon Cloud Systems',
    category: JobCategory.TECH,
    roleKeyword: 'Full Stack Developer',
    city: 'Abu Dhabi',
    experienceLevel: ExperienceLevel.THREE_PLUS,
    experienceText: '3+ years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 12000,
    salaryMax: 16000,
    source: JobSourceName.INDEED,
    postedAt: hoursAgo(20),
    description: 'Node.js APIs and React frontends for government digital services.',
  },
  {
    title: 'Backend Developer (Node.js)',
    company: 'Sahara Fintech',
    category: JobCategory.TECH,
    roleKeyword: 'Backend Developer',
    city: 'Remote',
    isRemote: true,
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '2-4 years',
    employmentType: EmploymentType.REMOTE,
    salaryMin: 9000,
    salaryMax: 13000,
    source: JobSourceName.NAUKRIGULF,
    postedAt: daysAgo(2),
    description: 'Design and scale payment APIs. Remote within the UAE.',
  },
  {
    title: 'IT Support Specialist',
    company: 'Emirates Logistics Group',
    category: JobCategory.TECH,
    roleKeyword: 'IT Support',
    city: 'Sharjah',
    experienceLevel: ExperienceLevel.FRESHER,
    experienceText: 'Fresher',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 3500,
    salaryMax: 4500,
    source: JobSourceName.INDEED,
    postedAt: daysAgo(1),
    description: 'Desktop support, network troubleshooting and user onboarding.',
  },
  {
    title: 'Help Desk Analyst',
    company: 'Gulf Retail Holdings',
    category: JobCategory.TECH,
    roleKeyword: 'Help Desk',
    city: 'Dubai',
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '1-2 years',
    employmentType: EmploymentType.CONTRACT,
    salaryMin: 4000,
    salaryMax: 5500,
    source: JobSourceName.LINKEDIN,
    postedAt: daysAgo(3),
    description: 'First-line support for 40+ retail stores across the UAE.',
  },
  // --- Sales ---
  {
    title: 'Sales Executive',
    company: 'Palm Properties Brokerage',
    category: JobCategory.SALES,
    roleKeyword: 'Sales Executive',
    city: 'Dubai',
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '1-3 years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 5000,
    salaryMax: 8000,
    source: JobSourceName.NAUKRIGULF,
    postedAt: hoursAgo(6),
    description: 'B2C sales with commission. UAE driving licence preferred.',
  },
  {
    title: 'Business Development Executive',
    company: 'Noor Trading LLC',
    category: JobCategory.SALES,
    roleKeyword: 'Business Development Executive',
    city: 'Abu Dhabi',
    experienceLevel: ExperienceLevel.THREE_PLUS,
    experienceText: '3-5 years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 8000,
    salaryMax: 11000,
    source: JobSourceName.LINKEDIN,
    postedAt: daysAgo(1),
    description: 'Grow B2B accounts across Abu Dhabi and Al Ain.',
  },
  {
    title: 'Retail Sales Associate',
    company: 'City Centre Fashion',
    category: JobCategory.SALES,
    roleKeyword: 'Retail Sales',
    city: 'Ajman',
    experienceLevel: ExperienceLevel.FRESHER,
    experienceText: 'Fresher',
    employmentType: EmploymentType.PART_TIME,
    salaryMin: 2500,
    salaryMax: 3500,
    source: JobSourceName.INDEED,
    postedAt: daysAgo(2),
    description: 'Customer service and sales on the shop floor, weekend shifts.',
  },
  {
    title: 'Telesales Representative',
    company: 'AquaPure Water Solutions',
    category: JobCategory.SALES,
    roleKeyword: 'Telesales',
    city: 'Sharjah',
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '1-2 years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 3000,
    salaryMax: 4500,
    source: JobSourceName.NAUKRIGULF,
    postedAt: daysAgo(4),
    description: 'Outbound calls to residential customers, Arabic and English.',
  },
  // --- Customer Service ---
  {
    title: 'Customer Service Representative',
    company: 'Emirates Post Group',
    category: JobCategory.CUSTOMER_SERVICE,
    roleKeyword: 'Customer Service Representative',
    city: 'Dubai',
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '1-3 years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 4500,
    salaryMax: 6000,
    source: JobSourceName.LINKEDIN,
    postedAt: hoursAgo(8),
    description: 'Handle customer enquiries across phone, email and chat.',
  },
  {
    title: 'Front Desk Receptionist',
    company: 'Marina Bay Hotel',
    category: JobCategory.CUSTOMER_SERVICE,
    roleKeyword: 'Receptionist',
    city: 'Ras Al Khaimah',
    experienceLevel: ExperienceLevel.FRESHER,
    experienceText: 'Fresher',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 3000,
    salaryMax: 4000,
    source: JobSourceName.INDEED,
    postedAt: daysAgo(1),
    description: 'Guest check-in/out and reservations for a 4-star property.',
  },
  {
    title: 'Customer Support Agent (Arabic Speaker)',
    company: 'SouqMart E-Commerce',
    category: JobCategory.CUSTOMER_SERVICE,
    roleKeyword: 'Customer Support Agent',
    city: 'Remote',
    isRemote: true,
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '1-3 years',
    employmentType: EmploymentType.REMOTE,
    salaryMin: 4000,
    salaryMax: 5500,
    source: JobSourceName.NAUKRIGULF,
    postedAt: daysAgo(3),
    description: 'Remote support for online shoppers, Arabic and English.',
  },
  {
    title: 'Client Relations Executive',
    company: 'Pearl Insurance Brokers',
    category: JobCategory.CUSTOMER_SERVICE,
    roleKeyword: 'Client Relations',
    city: 'Fujairah',
    experienceLevel: ExperienceLevel.THREE_PLUS,
    experienceText: '3+ years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 6000,
    salaryMax: 8000,
    source: JobSourceName.LINKEDIN,
    postedAt: daysAgo(5),
    description: 'Manage renewals and client relationships for SME accounts.',
  },
  // --- Call Center ---
  {
    title: 'Call Center Agent',
    company: 'Etisalat Channel Partner',
    category: JobCategory.CALL_CENTER,
    roleKeyword: 'Call Center Agent',
    city: 'Dubai',
    experienceLevel: ExperienceLevel.FRESHER,
    experienceText: 'Fresher',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 2800,
    salaryMax: 3500,
    source: JobSourceName.NAUKRIGULF,
    postedAt: hoursAgo(3),
    description: 'Inbound customer calls, rotational shifts, visa provided.',
  },
  {
    title: 'Telecaller - Banking Products',
    company: 'Gulf Financial Services',
    category: JobCategory.CALL_CENTER,
    roleKeyword: 'Telecaller',
    city: 'Umm Al Quwain',
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '1-2 years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 3000,
    salaryMax: 5000,
    source: JobSourceName.INDEED,
    postedAt: daysAgo(2),
    description: 'Outbound calls for credit card and loan products.',
  },
  {
    title: 'Contact Center Representative',
    company: 'Air Arabia Customer Hub',
    category: JobCategory.CALL_CENTER,
    roleKeyword: 'Contact Center Agent',
    city: 'Sharjah',
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '1-3 years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 4000,
    salaryMax: 5200,
    source: JobSourceName.LINKEDIN,
    postedAt: daysAgo(6),
    description: 'Reservations and customer care for airline passengers.',
  },
];

async function main(): Promise<void> {
  // Job sources (status reflects whether provider APIs are configured).
  const sources: { name: JobSourceName; displayName: string }[] = [
    { name: JobSourceName.LINKEDIN, displayName: 'LinkedIn' },
    { name: JobSourceName.INDEED, displayName: 'Indeed' },
    { name: JobSourceName.NAUKRIGULF, displayName: 'NaukriGulf' },
    { name: JobSourceName.GULFJOBSITES, displayName: 'GulfJobSites' },
  ];
  for (const source of sources) {
    await prisma.jobSource.upsert({
      where: { name: source.name },
      create: { ...source, status: SourceStatus.NOT_CONFIGURED },
      update: { displayName: source.displayName },
    });
  }

  // Sample jobs (idempotent via fingerprint).
  let inserted = 0;
  for (const job of SAMPLE_JOBS) {
    const fingerprint = jobFingerprint(job);
    const existing = await prisma.job.findUnique({ where: { fingerprint } });
    if (existing) continue;
    await prisma.job.create({
      data: {
        fingerprint,
        title: job.title,
        company: job.company,
        category: job.category,
        roleKeyword: job.roleKeyword,
        city: job.city,
        isRemote: job.isRemote ?? false,
        experienceLevel: job.experienceLevel,
        experienceText: job.experienceText,
        employmentType: job.employmentType,
        salaryMin: job.salaryMin ?? null,
        salaryMax: job.salaryMax ?? null,
        salaryText:
          job.salaryMin && job.salaryMax
            ? `AED ${job.salaryMin.toLocaleString()} - ${job.salaryMax.toLocaleString()}`
            : null,
        description: job.description,
        applyUrl: `https://example.com/jobs/${fingerprint.slice(0, 8)}`,
        source: job.source,
        sourceJobId: `seed-${fingerprint.slice(0, 8)}`,
        postedAt: job.postedAt,
        expiresAt: new Date(job.postedAt.getTime() + 30 * 86400000),
        isActive: true,
      },
    });
    inserted++;
  }

  // Demo user + preferences + alert.
  const demoUser = await prisma.user.upsert({
    where: { telegramId: BigInt(100000001) },
    create: {
      telegramId: BigInt(100000001),
      username: 'demo_user',
      firstName: 'Demo',
      preferences: {
        create: {
          category: JobCategory.TECH,
          city: 'Dubai',
          experienceLevel: ExperienceLevel.ONE_TO_THREE,
          alertsEnabled: true,
        },
      },
    },
    update: {},
  });

  const existingAlert = await prisma.jobAlert.findFirst({
    where: { userId: demoUser.id },
  });
  if (!existingAlert) {
    await prisma.jobAlert.create({
      data: {
        userId: demoUser.id,
        name: '💻 Tech Jobs in Dubai',
        category: JobCategory.TECH,
        city: 'Dubai',
        experienceLevel: ExperienceLevel.ONE_TO_THREE,
        postedWithinDays: 7,
        status: AlertStatus.ACTIVE,
      },
    });
  }

  console.log(
    `Seed complete: ${inserted} sample jobs inserted, 3 job sources, demo user + alert ready.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
