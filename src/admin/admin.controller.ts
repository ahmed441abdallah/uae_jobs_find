import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AlertStatus, SourceStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AdminGuard } from './admin.guard';

/**
 * Admin / dashboard API. All endpoints require the x-admin-api-key header.
 * BigInt telegramIds are serialized as strings.
 */
@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  /** Per-source fetch status, including failed/unavailable sources. */
  @Get('sources')
  async sources() {
    const sources = await this.prisma.jobSource.findMany({
      orderBy: { name: 'asc' },
    });
    const recentLogs = await this.prisma.searchLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return {
      sources: sources.map((s) => ({
        name: s.name,
        displayName: s.displayName,
        status: s.status,
        temporarilyUnavailable: s.status !== SourceStatus.AVAILABLE,
        lastCheckedAt: s.lastCheckedAt,
        lastSuccessAt: s.lastSuccessAt,
        lastError: s.lastError,
        totalJobsFetched: s.totalJobsFetched,
      })),
      recentSearchLogs: recentLogs,
    };
  }

  @Get('stats')
  async stats() {
    const since24h = new Date(Date.now() - 86400000);
    const [
      totalUsers,
      totalJobs,
      activeJobs,
      jobsLast24h,
      activeAlerts,
      pausedAlerts,
      savedJobs,
      notificationsSent,
      notificationsLast24h,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.job.count(),
      this.prisma.job.count({ where: { isActive: true } }),
      this.prisma.job.count({ where: { firstSeenAt: { gte: since24h } } }),
      this.prisma.jobAlert.count({ where: { status: AlertStatus.ACTIVE } }),
      this.prisma.jobAlert.count({ where: { status: AlertStatus.PAUSED } }),
      this.prisma.savedJob.count(),
      this.prisma.sentNotification.count(),
      this.prisma.sentNotification.count({
        where: { sentAt: { gte: since24h } },
      }),
    ]);
    const jobsByCategory = await this.prisma.job.groupBy({
      by: ['category'],
      where: { isActive: true },
      _count: { _all: true },
    });
    const jobsBySource = await this.prisma.job.groupBy({
      by: ['source'],
      where: { isActive: true },
      _count: { _all: true },
    });
    return {
      users: totalUsers,
      jobs: { total: totalJobs, active: activeJobs, newLast24h: jobsLast24h },
      alerts: { active: activeAlerts, paused: pausedAlerts },
      savedJobs,
      notifications: { total: notificationsSent, last24h: notificationsLast24h },
      jobsByCategory: Object.fromEntries(
        jobsByCategory.map((r) => [r.category, r._count._all]),
      ),
      jobsBySource: Object.fromEntries(
        jobsBySource.map((r) => [r.source, r._count._all]),
      ),
    };
  }

  @Get('users')
  async users(
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '50',
  ) {
    const take = Math.min(parseInt(pageSize, 10) || 50, 200);
    const skip = (Math.max(parseInt(page, 10) || 1, 1) - 1) * take;
    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          preferences: true,
          _count: { select: { alerts: true, savedJobs: true } },
        },
      }),
      this.prisma.user.count(),
    ]);
    return {
      total,
      page: Math.max(parseInt(page, 10) || 1, 1),
      pageSize: take,
      users: users.map((u) => ({
        ...u,
        telegramId: u.telegramId.toString(),
      })),
    };
  }

  @Get('alerts')
  async alerts(
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '50',
  ) {
    const take = Math.min(parseInt(pageSize, 10) || 50, 200);
    const skip = (Math.max(parseInt(page, 10) || 1, 1) - 1) * take;
    const [alerts, total] = await Promise.all([
      this.prisma.jobAlert.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          user: { select: { telegramId: true, username: true } },
        },
      }),
      this.prisma.jobAlert.count(),
    ]);
    return {
      total,
      page: Math.max(parseInt(page, 10) || 1, 1),
      pageSize: take,
      alerts: alerts.map((a) => ({
        ...a,
        user: { ...a.user, telegramId: a.user.telegramId.toString() },
      })),
    };
  }
}
