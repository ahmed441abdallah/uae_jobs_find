import {
  AlertStatus,
  EmploymentType,
  ExperienceLevel,
  Job,
  JobAlert,
  JobCategory,
  JobSourceName,
} from '@prisma/client';
import { AlertsService } from '../alerts/alerts.service';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { NotificationSender } from './notification-sender.interface';
import { NotificationsService } from './notifications.service';

function makeJob(overrides: Partial<Job> = {}): Job {
  const now = new Date();
  return {
    id: 'job-1',
    fingerprint: 'fp-1',
    title: 'Frontend Developer',
    company: 'Acme',
    category: JobCategory.TECH,
    roleKeyword: 'Frontend Developer',
    city: 'Dubai',
    isRemote: false,
    experienceLevel: ExperienceLevel.ONE_TO_THREE,
    experienceText: '1-3 years',
    employmentType: EmploymentType.FULL_TIME,
    salaryMin: 6000,
    salaryMax: 8000,
    salaryText: 'AED 6,000 - 8,000',
    description: null,
    applyUrl: 'https://example.com/jobs/1',
    source: JobSourceName.LINKEDIN,
    sourceJobId: 'li-1',
    postedAt: now,
    expiresAt: null,
    isActive: true,
    firstSeenAt: now,
    lastSeenAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeAlert(
  overrides: Partial<JobAlert> = {},
): JobAlert & { user: { id: string; telegramId: bigint; isBlocked: boolean } } {
  const now = new Date();
  return {
    id: 'alert-1',
    userId: 'user-1',
    name: '💻 Tech Jobs in Dubai',
    category: JobCategory.TECH,
    keywords: [],
    city: 'Dubai',
    experienceLevel: null,
    employmentType: null,
    minSalary: null,
    maxSalary: null,
    postedWithinDays: 7,
    status: AlertStatus.ACTIVE,
    lastNotifiedAt: null,
    createdAt: now,
    updatedAt: now,
    user: { id: 'user-1', telegramId: BigInt(12345), isBlocked: false },
    ...overrides,
  };
}

describe('NotificationsService.dispatchForNewJobs', () => {
  let prisma: {
    sentNotification: {
      findMany: jest.Mock;
      create: jest.Mock;
    };
  };
  let alertsService: { listActiveAlerts: jest.Mock; touchNotified: jest.Mock };
  let usersService: { markBlocked: jest.Mock };
  let sender: { sendJobCard: jest.Mock };
  let service: NotificationsService;

  beforeEach(() => {
    prisma = {
      sentNotification: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    alertsService = {
      listActiveAlerts: jest.fn().mockResolvedValue([makeAlert()]),
      touchNotified: jest.fn().mockResolvedValue(undefined),
    };
    usersService = { markBlocked: jest.fn().mockResolvedValue(undefined) };
    sender = { sendJobCard: jest.fn().mockResolvedValue(undefined) };

    service = new NotificationsService(
      prisma as unknown as PrismaService,
      alertsService as unknown as AlertsService,
      usersService as unknown as UsersService,
      sender as unknown as NotificationSender,
    );
  });

  it('sends a new matching job and records the notification', async () => {
    const job = makeJob();
    const result = await service.dispatchForNewJobs([job]);

    expect(sender.sendJobCard).toHaveBeenCalledTimes(1);
    expect(sender.sendJobCard).toHaveBeenCalledWith(
      BigInt(12345),
      job,
      '💻 Tech Jobs in Dubai',
    );
    expect(prisma.sentNotification.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', jobId: 'job-1', alertId: 'alert-1' },
    });
    expect(result.notificationsSent).toBe(1);
    expect(alertsService.touchNotified).toHaveBeenCalledWith('alert-1');
  });

  it('does not send jobs that do not match the alert', async () => {
    const salesJob = makeJob({
      id: 'job-2',
      title: 'Sales Executive',
      category: JobCategory.SALES,
    });
    const result = await service.dispatchForNewJobs([salesJob]);

    expect(sender.sendJobCard).not.toHaveBeenCalled();
    expect(result.notificationsSent).toBe(0);
  });

  it('never sends the same job to the same user twice (already in sent_notifications)', async () => {
    prisma.sentNotification.findMany.mockResolvedValue([{ jobId: 'job-1' }]);

    const result = await service.dispatchForNewJobs([makeJob()]);

    expect(sender.sendJobCard).not.toHaveBeenCalled();
    expect(prisma.sentNotification.create).not.toHaveBeenCalled();
    expect(result.skippedAlreadySent).toBe(1);
  });

  it('does not double-send when two alerts of the same user match', async () => {
    alertsService.listActiveAlerts.mockResolvedValue([
      makeAlert({ id: 'alert-1' }),
      makeAlert({ id: 'alert-2', name: 'All UAE tech' }),
    ]);

    const result = await service.dispatchForNewJobs([makeJob()]);

    expect(sender.sendJobCard).toHaveBeenCalledTimes(1);
    expect(result.notificationsSent).toBe(1);
    expect(result.skippedAlreadySent).toBe(1);
  });

  it('sends nothing when there are no new jobs', async () => {
    const result = await service.dispatchForNewJobs([]);
    expect(alertsService.listActiveAlerts).not.toHaveBeenCalled();
    expect(sender.sendJobCard).not.toHaveBeenCalled();
    expect(result.notificationsSent).toBe(0);
  });

  it('marks the user blocked on Telegram 403 and keeps going', async () => {
    sender.sendJobCard.mockRejectedValue(
      new Error('403: Forbidden: bot was blocked by the user'),
    );

    const result = await service.dispatchForNewJobs([makeJob()]);

    expect(result.failures).toBe(1);
    expect(result.notificationsSent).toBe(0);
    expect(usersService.markBlocked).toHaveBeenCalledWith('user-1');
    // A failed send must NOT be recorded as sent.
    expect(prisma.sentNotification.create).not.toHaveBeenCalled();
  });
});
