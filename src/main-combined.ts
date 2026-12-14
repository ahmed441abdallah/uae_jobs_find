/**
 * Single-process entrypoint for one-service free tiers (e.g. Render
 * free web service): HTTP app (Telegram webhook receiver + admin /
 * health API) AND the BullMQ worker (30-minute fetch processor +
 * scheduler + notification dispatch) in one process.
 *
 * In webhook mode there is no long polling, so nothing competes for
 * Telegram updates. The scheduler registers the repeatable job under
 * a fixed job id, so it is registered exactly once, and the
 * sent_notifications unique constraint still prevents duplicate
 * notifications.
 *
 * Start with: npm run start:combined
 */
process.env.RUN_WORKER_IN_PROCESS =
  process.env.RUN_WORKER_IN_PROCESS ?? 'true';
process.env.BOT_LAUNCH_UPDATES = process.env.BOT_LAUNCH_UPDATES ?? 'true';

// Import after the env defaults above are set: AppModule reads
// RUN_WORKER_IN_PROCESS when its imports are evaluated.
void import('./bootstrap').then(({ bootstrapApp }) => bootstrapApp());
