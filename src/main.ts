import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppConfig } from './config/configuration';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<AppConfig, true>>(ConfigService);
  const port = config.get('port', { infer: true });

  app.enableShutdownHooks();
  await app.listen(port);
  logger.log(`UAE Jobs Bot API listening on http://localhost:${port}`);
  logger.log(`Health check: http://localhost:${port}/health`);
}

void bootstrap();
