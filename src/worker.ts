import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';

/**
 * Background worker entrypoint: runs the BullMQ processor that fetches
 * jobs every 30 minutes and dispatches alert notifications.
 * Start with: npm run start:worker
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('Worker');
  // The worker must not consume Telegram updates (the app process does);
  // it only sends messages through the bot API.
  process.env.BOT_LAUNCH_UPDATES = process.env.BOT_LAUNCH_UPDATES ?? 'false';
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  logger.log('UAE Jobs worker started (fetch cycle every 30 minutes)');
}

void bootstrap();
