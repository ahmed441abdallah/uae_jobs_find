import { Job } from '@prisma/client';

/**
 * Abstraction over "deliver a job card to a Telegram user".
 * Implemented by the bot module; mocked in unit tests.
 */
export interface NotificationSender {
  sendJobCard(telegramId: bigint, job: Job, alertName?: string): Promise<void>;
}

export const NOTIFICATION_SENDER = 'NOTIFICATION_SENDER';
