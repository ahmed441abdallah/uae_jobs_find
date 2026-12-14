import { Injectable } from '@nestjs/common';
import {
  EmploymentType,
  ExperienceLevel,
  JobCategory,
  User,
  UserPreference,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface PreferenceUpdate {
  category?: JobCategory | null;
  city?: string | null;
  experienceLevel?: ExperienceLevel | null;
  employmentType?: EmploymentType | null;
  minSalary?: number | null;
  maxSalary?: number | null;
  postedWithinDays?: number;
  alertsEnabled?: boolean;
}

export interface TelegramProfile {
  telegramId: bigint;
  username?: string;
  firstName?: string;
  lastName?: string;
  languageCode?: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Create the user on first contact, refresh profile fields afterwards. */
  async upsertFromTelegram(profile: TelegramProfile): Promise<User> {
    return this.prisma.user.upsert({
      where: { telegramId: profile.telegramId },
      create: {
        telegramId: profile.telegramId,
        username: profile.username,
        firstName: profile.firstName,
        lastName: profile.lastName,
        languageCode: profile.languageCode,
        preferences: { create: {} },
      },
      update: {
        username: profile.username,
        firstName: profile.firstName,
        lastName: profile.lastName,
        languageCode: profile.languageCode,
        isBlocked: false,
      },
    });
  }

  async findByTelegramId(telegramId: bigint): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { telegramId } });
  }

  async getPreferences(userId: string): Promise<UserPreference> {
    return this.prisma.userPreference.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  }

  async updatePreferences(
    userId: string,
    data: PreferenceUpdate,
  ): Promise<UserPreference> {
    return this.prisma.userPreference.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }

  async saveJob(userId: string, jobId: string): Promise<void> {
    await this.prisma.savedJob.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId },
      update: {},
    });
  }

  async removeSavedJob(userId: string, jobId: string): Promise<void> {
    await this.prisma.savedJob.deleteMany({ where: { userId, jobId } });
  }

  async listSavedJobs(userId: string, take = 20) {
    return this.prisma.savedJob.findMany({
      where: { userId },
      include: { job: true },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  async markBlocked(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { isBlocked: true },
    });
  }
}
