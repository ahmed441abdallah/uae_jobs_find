import { Injectable } from '@nestjs/common';
import {
  AlertStatus,
  EmploymentType,
  ExperienceLevel,
  JobAlert,
  JobCategory,
} from '@prisma/client';
import { CATEGORY_LABELS } from '../common/constants';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateAlertInput {
  category?: JobCategory | null;
  keywords?: string[];
  city?: string | null;
  experienceLevel?: ExperienceLevel | null;
  employmentType?: EmploymentType | null;
  minSalary?: number | null;
  maxSalary?: number | null;
  postedWithinDays?: number;
}

@Injectable()
export class AlertsService {
  constructor(private readonly prisma: PrismaService) {}

  async createAlert(userId: string, input: CreateAlertInput): Promise<JobAlert> {
    const name = input.category
      ? `${CATEGORY_LABELS[input.category]}${input.city ? ` in ${input.city}` : ' in UAE'}`
      : `UAE jobs${input.city ? ` in ${input.city}` : ''}`;
    return this.prisma.jobAlert.create({
      data: {
        userId,
        name,
        category: input.category ?? null,
        keywords: input.keywords ?? [],
        city: input.city ?? null,
        experienceLevel: input.experienceLevel ?? null,
        employmentType: input.employmentType ?? null,
        minSalary: input.minSalary ?? null,
        maxSalary: input.maxSalary ?? null,
        postedWithinDays: input.postedWithinDays ?? 7,
        status: AlertStatus.ACTIVE,
      },
    });
  }

  async listAlerts(userId: string): Promise<JobAlert[]> {
    return this.prisma.jobAlert.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** All active alerts belonging to users who have alerts enabled. */
  async listActiveAlerts(): Promise<(JobAlert & { user: { id: string; telegramId: bigint; isBlocked: boolean } })[]> {
    return this.prisma.jobAlert.findMany({
      where: {
        status: AlertStatus.ACTIVE,
        user: { isBlocked: false, preferences: { alertsEnabled: true } },
      },
      include: {
        user: { select: { id: true, telegramId: true, isBlocked: true } },
      },
    });
  }

  async setStatus(
    userId: string,
    alertId: string,
    status: AlertStatus,
  ): Promise<JobAlert | null> {
    const alert = await this.prisma.jobAlert.findFirst({
      where: { id: alertId, userId },
    });
    if (!alert) return null;
    return this.prisma.jobAlert.update({
      where: { id: alertId },
      data: { status },
    });
  }

  async deleteAlert(userId: string, alertId: string): Promise<boolean> {
    const result = await this.prisma.jobAlert.deleteMany({
      where: { id: alertId, userId },
    });
    return result.count > 0;
  }

  async touchNotified(alertId: string): Promise<void> {
    await this.prisma.jobAlert.update({
      where: { id: alertId },
      data: { lastNotifiedAt: new Date() },
    });
  }
}
