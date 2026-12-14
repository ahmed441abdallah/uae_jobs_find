import { Inject, Injectable, Logger } from '@nestjs/common';
import { Job } from '@prisma/client';
import { AlertsService } from '../alerts/alerts.service';
import { jobMatchesAlert } from '../common/matching';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import {
  NOTIFICATION_SENDER,
  NotificationSender,
} from './notification-sender.interface';

export interface DispatchResult {
  alertsChecked: number;
  notificationsSent: number;
  skippedAlreadySent: number;
  failures: number;
}

/**
 * Sends NEW jobs to users whose active alerts match them.
 *
 * Guarantees:
 * - only jobs passed in (freshly inserted this cycle) are considered,
 *   so users are never re-notified about old listings;
 * - a job must match the alert criteria (category/city/experience/
 *   type/salary/date window, not expired);
 * - sent_notifications' unique (userId, jobId) constraint plus an
 *   explicit pre-check means the same job is never sent twice to the
 *   same user, even across multiple matching alerts.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly alertsService: AlertsService,
    private readonly usersService: UsersService,
    @Inject(NOTIFICATION_SENDER) private readonly sender: NotificationSender,
  ) {}

  async dispatchForNewJobs(newJobs: Job[]): Promise<DispatchResult> {
    const result: DispatchResult = {
      alertsChecked: 0,
      notificationsSent: 0,
      skippedAlreadySent: 0,
      failures: 0,
    };
    if (newJobs.length === 0) return result;

    const alerts = await this.alertsService.listActiveAlerts();
    result.alertsChecked = alerts.length;
    if (alerts.length === 0) return result;

    const now = new Date();
    // Track (userId:jobId) pairs handled in this run so two matching
    // alerts for the same user don't double-send within one cycle.
    const handledThisRun = new Set<string>();

    for (const alert of alerts) {
      const matching = newJobs.filter((job) =>
        jobMatchesAlert(job, alert, now),
      );
      if (matching.length === 0) continue;

      const alreadySent = await this.prisma.sentNotification.findMany({
        where: {
          userId: alert.userId,
          jobId: { in: matching.map((j) => j.id) },
        },
        select: { jobId: true },
      });
      const sentJobIds = new Set(alreadySent.map((s) => s.jobId));

      let sentForAlert = 0;
      for (const job of matching) {
        const pairKey = `${alert.userId}:${job.id}`;
        if (sentJobIds.has(job.id) || handledThisRun.has(pairKey)) {
          result.skippedAlreadySent++;
          continue;
        }
        handledThisRun.add(pairKey);

        try {
          await this.sender.sendJobCard(alert.user.telegramId, job, alert.name);
          await this.prisma.sentNotification.create({
            data: { userId: alert.userId, jobId: job.id, alertId: alert.id },
          });
          result.notificationsSent++;
          sentForAlert++;
        } catch (error) {
          result.failures++;
          const message =
            error instanceof Error ? error.message : String(error);
          this.logger.error(
            `Failed to notify user ${alert.userId} about job ${job.id}: ${message}`,
          );
          // Telegram 403 = user blocked the bot; stop notifying them.
          if (/403|blocked/i.test(message)) {
            await this.usersService.markBlocked(alert.userId);
          }
        }
      }

      if (sentForAlert > 0) {
        await this.alertsService.touchNotified(alert.id);
      }
    }

    this.logger.log(
      `Dispatch complete: ${result.notificationsSent} sent, ` +
        `${result.skippedAlreadySent} skipped (already sent), ` +
        `${result.failures} failures, ${result.alertsChecked} alerts checked`,
    );
    return result;
  }
}
