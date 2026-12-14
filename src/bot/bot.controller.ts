import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../config/configuration';
import { BotService } from './bot.service';

/**
 * Telegram webhook receiver (used when TELEGRAM_MODE=webhook).
 * The route path comes from TELEGRAM_WEBHOOK_PATH at process start.
 */
@Controller()
export class BotController {
  private readonly logger = new Logger(BotController.name);

  constructor(
    private readonly botService: BotService,
    private readonly configService: ConfigService<AppConfig, true>,
  ) {}

  @Post(process.env.TELEGRAM_WEBHOOK_PATH ?? '/telegram/webhook')
  @HttpCode(200)
  async handleUpdate(
    @Body() update: unknown,
    @Headers('x-telegram-bot-api-secret-token') secret?: string,
  ): Promise<{ ok: true }> {
    const expected = this.configService.get('telegram.webhookSecret', {
      infer: true,
    });
    if (expected && secret !== expected) {
      this.logger.warn('Rejected webhook update with invalid secret token');
      throw new UnauthorizedException('Invalid webhook secret');
    }
    await this.botService.handleWebhookUpdate(update);
    return { ok: true };
  }
}
