import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppConfig } from './config/configuration';

/**
 * Shared HTTP bootstrap for the app entrypoints (main.ts and
 * main-combined.ts). Listens on process.env.PORT (via config), which
 * is what Render and other PaaS providers inject.
 */
export async function bootstrapApp(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<AppConfig, true>>(ConfigService);
  const port = config.get('port', { infer: true });
  const runWorkerInProcess = config.get('runWorkerInProcess', {
    infer: true,
  });

  app.enableShutdownHooks();
  await app.listen(port);
  logger.log(`UAE Jobs Bot API listening on port ${port}`);
  logger.log(`Health check: http://localhost:${port}/health`);
  logger.log(
    runWorkerInProcess
      ? 'Worker (BullMQ processor + scheduler) running in this process'
      : 'Worker NOT running in this process (RUN_WORKER_IN_PROCESS=false)',
  );
}
