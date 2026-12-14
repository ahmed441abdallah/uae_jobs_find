import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AlertStatus,
  EmploymentType,
  ExperienceLevel,
  Job,
  JobCategory,
} from '@prisma/client';
import { Context, Telegraf } from 'telegraf';
import { AlertsService } from '../alerts/alerts.service';
import { CATEGORY_LABELS, EXPERIENCE_LABELS } from '../common/constants';
import { AppConfig } from '../config/configuration';
import { JobSearchFilters, JobsService } from '../jobs/jobs.service';
import { NotificationSender } from '../notifications/notification-sender.interface';
import { UsersService } from '../users/users.service';
import { formatAlert, formatJobCard, formatJobDetails } from './formatters';
import {
  alertManagementKeyboard,
  alertPreferenceKeyboard,
  categoryKeyboard,
  cityKeyboard,
  employmentTypeKeyboard,
  experienceKeyboard,
  jobCardKeyboard,
  nextJobsKeyboard,
  postedWithinKeyboard,
  salaryKeyboard,
  savedJobKeyboard,
  settingsCategoryKeyboard,
  settingsKeyboard,
} from './keyboards';

interface SearchSession {
  filters: JobSearchFilters & { category?: JobCategory };
  /** Filters being built during the /search flow. */
  draft: {
    category?: JobCategory;
    city?: string;
    experienceLevel?: ExperienceLevel;
    employmentType?: EmploymentType;
    minSalary?: number;
    maxSalary?: number;
    postedWithinDays?: number;
  };
}

const HELP_TEXT = [
  '🤖 <b>UAE Jobs Bot</b> — fresh vacancies across the Emirates.',
  '',
  '<b>Commands</b>',
  '/start — welcome & category selection',
  '/search — search with filters (city, experience, type, salary, date)',
  '/latest — latest UAE jobs',
  '/tech — Technology & IT jobs',
  '/sales — Sales jobs',
  '/customer_service — Customer Service jobs',
  '/call_center — Call Center jobs',
  '/alerts — manage your job alerts (pause / resume / delete)',
  '/saved — your saved jobs',
  '/settings — city, category, experience & notification preferences',
  '/help — this message',
  '',
  '🔔 Create an alert and I will message you automatically when new matching jobs appear (checked every 30 minutes).',
].join('\n');

/**
 * Telegraf bot: commands, inline-button filter flow, job cards with
 * pagination, saved jobs, alert management and settings.
 * Also implements NotificationSender for the alerts pipeline.
 */
@Injectable()
export class BotService
  implements OnModuleInit, OnModuleDestroy, NotificationSender
{
  private readonly logger = new Logger(BotService.name);
  private readonly bot: Telegraf;
  private readonly pageSize: number;
  private readonly sessions = new Map<number, SearchSession>();
  private readonly lastActionAt = new Map<number, number>();
  /** True only when long polling was actually launched in this process. */
  private pollingLaunched = false;

  constructor(
    private readonly configService: ConfigService<AppConfig, true>,
    private readonly usersService: UsersService,
    private readonly jobsService: JobsService,
    private readonly alertsService: AlertsService,
  ) {
    const token = this.configService.get('telegram.botToken', { infer: true });
    this.bot = new Telegraf(token);
    this.pageSize = this.configService.get('jobsPageSize', { infer: true });
    this.registerHandlers();
  }

  async onModuleInit(): Promise<void> {
    const telegram = this.configService.get('telegram', { infer: true });
    // The worker process sets BOT_LAUNCH_UPDATES=false: it only needs the
    // sender, and Telegram allows a single getUpdates consumer.
    const launchUpdates = process.env.BOT_LAUNCH_UPDATES !== 'false';
    if (!launchUpdates) {
      this.logger.log('Bot update handling disabled in this process (sender only)');
      return;
    }
    if (telegram.mode === 'webhook') {
      const url = `${telegram.webhookDomain.replace(/\/$/, '')}${telegram.webhookPath}`;
      // Fire-and-forget with retries: a transient Telegram/network failure
      // at boot must never crash the process (it failed the first Render
      // deploy). The HTTP server, scheduler and worker keep running; the
      // webhook can also be re-registered on the next restart.
      void this.registerWebhookWithRetry(url, telegram.webhookSecret);
    } else {
      // Long polling; launch() resolves when the bot stops, so don't await.
      this.pollingLaunched = true;
      void this.bot.launch().catch((error: Error) => {
        this.logger.error(
          `Telegram polling failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      });
      this.logger.log('Telegram bot started (long polling)');
    }
  }

  /**
   * Registers the Telegram webhook with a few retries and backoff.
   * Never throws: final failure is logged as an error and startup
   * continues without the webhook.
   */
  private async registerWebhookWithRetry(
    url: string,
    webhookSecret: string,
  ): Promise<void> {
    const delaysMs = [2000, 5000, 10000];
    for (let attempt = 1; attempt <= delaysMs.length + 1; attempt++) {
      try {
        await this.bot.telegram.setWebhook(url, {
          secret_token: webhookSecret || undefined,
        });
        this.logger.log(`Telegram webhook set to ${url}`);
        return;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        if (attempt > delaysMs.length) {
          this.logger.error(
            `Failed to set Telegram webhook to ${url} after ${attempt} attempts: ${message}. ` +
              'Continuing startup without webhook registration; it will be retried on next restart.',
          );
          return;
        }
        const delay = delaysMs[attempt - 1];
        this.logger.warn(
          `Setting Telegram webhook failed (attempt ${attempt}): ${message}. Retrying in ${delay / 1000}s…`,
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    // bot.stop() throws "Bot is not running!" unless polling was launched
    // (webhook mode / sender-only worker). Only stop polling, and never
    // let shutdown throw.
    if (this.pollingLaunched) {
      try {
        this.bot.stop('SIGTERM');
      } catch (error) {
        this.logger.warn(
          `Bot stop during shutdown failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  /** Webhook entry point used by BotController in webhook mode. */
  async handleWebhookUpdate(update: unknown): Promise<void> {
    await this.bot.handleUpdate(update as never);
  }

  /** NotificationSender implementation used by the alerts pipeline. */
  async sendJobCard(
    telegramId: bigint,
    job: Job,
    alertName?: string,
  ): Promise<void> {
    const header = alertName
      ? `🔔 <b>New job matching your alert</b> (${alertName})\n\n`
      : '';
    await this.bot.telegram.sendMessage(
      telegramId.toString(),
      header + formatJobCard(job),
      { parse_mode: 'HTML', ...jobCardKeyboard(job) },
    );
  }

  // ------------------------------------------------------------------
  // Handler registration
  // ------------------------------------------------------------------

  private registerHandlers(): void {
    this.bot.use(async (ctx, next) => {
      const userId = ctx.from?.id;
      if (userId !== undefined) {
        // Per-user rate limiting: at most one action every 700ms.
        const now = Date.now();
        const last = this.lastActionAt.get(userId) ?? 0;
        if (now - last < 700) {
          if (ctx.callbackQuery) {
            await ctx.answerCbQuery('⏳ One moment…').catch(() => undefined);
          }
          return;
        }
        this.lastActionAt.set(userId, now);
        await this.ensureUser(ctx);
      }
      return next();
    });

    this.bot.start((ctx) => this.onStart(ctx));
    this.bot.help((ctx) => ctx.reply(HELP_TEXT, { parse_mode: 'HTML' }));
    this.bot.command('search', (ctx) => this.onSearchCommand(ctx));
    this.bot.command('latest', (ctx) => this.showJobs(ctx, {}, 1));
    this.bot.command('tech', (ctx) =>
      this.showJobs(ctx, { category: JobCategory.TECH }, 1),
    );
    this.bot.command('sales', (ctx) =>
      this.showJobs(ctx, { category: JobCategory.SALES }, 1),
    );
    this.bot.command('customer_service', (ctx) =>
      this.showJobs(ctx, { category: JobCategory.CUSTOMER_SERVICE }, 1),
    );
    this.bot.command('call_center', (ctx) =>
      this.showJobs(ctx, { category: JobCategory.CALL_CENTER }, 1),
    );
    this.bot.command('alerts', (ctx) => this.onAlerts(ctx));
    this.bot.command('saved', (ctx) => this.onSaved(ctx));
    this.bot.command('settings', (ctx) => this.onSettings(ctx));

    this.bot.on('callback_query', (ctx) => this.onCallback(ctx));
    this.bot.catch((error, ctx) => {
      this.logger.error(
        `Bot error for update ${ctx.update.update_id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  }

  private async ensureUser(ctx: Context): Promise<void> {
    if (!ctx.from) return;
    await this.usersService.upsertFromTelegram({
      telegramId: BigInt(ctx.from.id),
      username: ctx.from.username,
      firstName: ctx.from.first_name,
      lastName: ctx.from.last_name,
      languageCode: ctx.from.language_code,
    });
  }

  private session(ctx: Context): SearchSession {
    const id = ctx.from?.id ?? 0;
    let session = this.sessions.get(id);
    if (!session) {
      session = { filters: {}, draft: {} };
      this.sessions.set(id, session);
    }
    return session;
  }

  private async currentUser(ctx: Context) {
    const user = await this.usersService.findByTelegramId(
      BigInt(ctx.from?.id ?? 0),
    );
    if (!user) throw new Error('User not found after upsert');
    return user;
  }

  // ------------------------------------------------------------------
  // Commands
  // ------------------------------------------------------------------

  private async onStart(ctx: Context): Promise<void> {
    const name = ctx.from?.first_name ?? 'there';
    await ctx.reply(
      [
        `👋 Welcome, ${name}!`,
        '',
        'I find the latest jobs in the UAE — Dubai, Abu Dhabi, Sharjah and beyond — and alert you when new matching vacancies appear.',
        '',
        'Pick a category to start:',
      ].join('\n'),
      categoryKeyboard(),
    );
  }

  private async onSearchCommand(ctx: Context): Promise<void> {
    this.session(ctx).draft = {};
    await ctx.reply('🔎 Choose a job category:', categoryKeyboard());
  }

  private async onAlerts(ctx: Context): Promise<void> {
    const user = await this.currentUser(ctx);
    const alerts = await this.alertsService.listAlerts(user.id);
    if (alerts.length === 0) {
      await ctx.reply(
        '🔕 You have no job alerts yet.\nUse /search, pick your filters, and choose "alert me" — or tap 🔔 Create Alert on any job card.',
      );
      return;
    }
    await ctx.reply(`🔔 Your job alerts (${alerts.length}):`);
    for (const alert of alerts) {
      await ctx.reply(formatAlert(alert), {
        parse_mode: 'HTML',
        ...alertManagementKeyboard(alert.id, alert.status === AlertStatus.ACTIVE),
      });
    }
  }

  private async onSaved(ctx: Context): Promise<void> {
    const user = await this.currentUser(ctx);
    const saved = await this.usersService.listSavedJobs(user.id);
    if (saved.length === 0) {
      await ctx.reply(
        '⭐ No saved jobs yet. Tap ⭐ Save Job on any job card to keep it here.',
      );
      return;
    }
    await ctx.reply(`⭐ Your saved jobs (${saved.length}):`);
    for (const entry of saved) {
      await ctx.reply(formatJobCard(entry.job), {
        parse_mode: 'HTML',
        ...savedJobKeyboard(entry.job),
      });
    }
  }

  private async onSettings(ctx: Context): Promise<void> {
    const user = await this.currentUser(ctx);
    const prefs = await this.usersService.getPreferences(user.id);
    const lines = [
      '⚙️ <b>Your settings</b>',
      `Category: ${prefs.category ? CATEGORY_LABELS[prefs.category] : 'All categories'}`,
      `City: ${prefs.city ?? 'All UAE'}`,
      `Experience: ${prefs.experienceLevel ? EXPERIENCE_LABELS[prefs.experienceLevel] : 'Any'}`,
      `Alerts: ${prefs.alertsEnabled ? '🔔 ON' : '🔕 OFF'}`,
    ];
    await ctx.reply(lines.join('\n'), {
      parse_mode: 'HTML',
      ...settingsKeyboard(prefs.alertsEnabled),
    });
  }

  // ------------------------------------------------------------------
  // Job listing + pagination
  // ------------------------------------------------------------------

  private async showJobs(
    ctx: Context,
    filters: JobSearchFilters,
    page: number,
  ): Promise<void> {
    const session = this.session(ctx);
    session.filters = filters;
    const result = await this.jobsService.search(filters, page, this.pageSize);

    if (result.total === 0) {
      await ctx.reply(
        '😕 No matching jobs found right now. New vacancies are checked every 30 minutes — create an alert with /search and I will notify you.',
      );
      return;
    }

    const scope = filters.category
      ? CATEGORY_LABELS[filters.category]
      : '🇦🇪 Latest UAE jobs';
    await ctx.reply(
      `${scope} — ${result.total} job(s), page ${result.page}:`,
    );
    for (const job of result.jobs) {
      await ctx.reply(formatJobCard(job), {
        parse_mode: 'HTML',
        ...jobCardKeyboard(job),
      });
    }
    if (result.hasNext) {
      await ctx.reply(
        'More jobs available 👇',
        nextJobsKeyboard(result.page + 1),
      );
    }
  }

  // ------------------------------------------------------------------
  // Callback routing (filter flow, cards, alerts, settings)
  // ------------------------------------------------------------------

  private async onCallback(ctx: Context): Promise<void> {
    const data =
      ctx.callbackQuery && 'data' in ctx.callbackQuery
        ? ctx.callbackQuery.data
        : undefined;
    if (!data) return;
    const [action, value] = data.split(/:(.*)/s).filter(Boolean);
    const session = this.session(ctx);

    try {
      switch (action) {
        case 'cat':
          session.draft = { category: value as JobCategory };
          await ctx.answerCbQuery();
          await ctx.reply('📍 Preferred city?', cityKeyboard());
          break;

        case 'city':
          session.draft.city = value === 'ALL' ? undefined : value;
          await ctx.answerCbQuery();
          await ctx.reply('🎯 Experience level?', experienceKeyboard());
          break;

        case 'exp':
          session.draft.experienceLevel =
            value === 'ANY' ? undefined : (value as ExperienceLevel);
          await ctx.answerCbQuery();
          await ctx.reply('🕒 Employment type?', employmentTypeKeyboard());
          break;

        case 'type':
          session.draft.employmentType =
            value === 'ANY' ? undefined : (value as EmploymentType);
          await ctx.answerCbQuery();
          await ctx.reply('💰 Salary range (AED/month)?', salaryKeyboard());
          break;

        case 'sal': {
          if (value === 'ANY') {
            session.draft.minSalary = undefined;
            session.draft.maxSalary = undefined;
          } else {
            const [min, max] = value.split('-').map(Number);
            session.draft.minSalary = min;
            session.draft.maxSalary = max;
          }
          await ctx.answerCbQuery();
          await ctx.reply('📅 Date posted?', postedWithinKeyboard());
          break;
        }

        case 'days':
          session.draft.postedWithinDays = parseInt(value, 10);
          await ctx.answerCbQuery();
          await ctx.reply(
            '🔔 Want automatic alerts for new jobs matching these filters?',
            alertPreferenceKeyboard(),
          );
          break;

        case 'alertpref': {
          await ctx.answerCbQuery();
          const user = await this.currentUser(ctx);
          const draft = session.draft;
          // Persist the chosen filters as the user's preferences.
          await this.usersService.updatePreferences(user.id, {
            category: draft.category ?? null,
            city: draft.city ?? null,
            experienceLevel: draft.experienceLevel ?? null,
            employmentType: draft.employmentType ?? null,
            minSalary: draft.minSalary ?? null,
            maxSalary: draft.maxSalary ?? null,
            postedWithinDays: draft.postedWithinDays ?? 7,
            alertsEnabled: value === 'on',
          });
          if (value === 'on') {
            const alert = await this.alertsService.createAlert(user.id, {
              category: draft.category ?? null,
              city: draft.city ?? null,
              experienceLevel: draft.experienceLevel ?? null,
              employmentType: draft.employmentType ?? null,
              minSalary: draft.minSalary ?? null,
              maxSalary: draft.maxSalary ?? null,
              postedWithinDays: draft.postedWithinDays ?? 7,
            });
            await ctx.reply(
              `🔔 Alert created: <b>${alert.name}</b>\nI'll message you when new matching jobs appear. Manage it anytime with /alerts.`,
              { parse_mode: 'HTML' },
            );
          }
          await this.showJobs(
            ctx,
            {
              category: draft.category,
              city: draft.city,
              experienceLevel: draft.experienceLevel,
              employmentType: draft.employmentType,
              minSalary: draft.minSalary,
              maxSalary: draft.maxSalary,
              postedWithinDays: draft.postedWithinDays ?? 7,
            },
            1,
          );
          break;
        }

        case 'next':
          await ctx.answerCbQuery();
          await this.showJobs(ctx, session.filters, parseInt(value, 10));
          break;

        case 'save': {
          const user = await this.currentUser(ctx);
          await this.usersService.saveJob(user.id, value);
          await ctx.answerCbQuery('⭐ Saved! See /saved');
          break;
        }

        case 'unsave': {
          const user = await this.currentUser(ctx);
          await this.usersService.removeSavedJob(user.id, value);
          await ctx.answerCbQuery('🗑 Removed from saved jobs');
          break;
        }

        case 'details': {
          const job = await this.jobsService.findById(value);
          await ctx.answerCbQuery();
          if (job) {
            await ctx.reply(formatJobDetails(job), {
              parse_mode: 'HTML',
              ...jobCardKeyboard(job),
            });
          } else {
            await ctx.reply('This job is no longer available.');
          }
          break;
        }

        case 'alertjob': {
          const job = await this.jobsService.findById(value);
          const user = await this.currentUser(ctx);
          await ctx.answerCbQuery();
          if (!job) {
            await ctx.reply('This job is no longer available.');
            break;
          }
          const alert = await this.alertsService.createAlert(user.id, {
            category: job.category,
            city: job.city === 'Remote' ? null : job.city,
            postedWithinDays: 7,
          });
          await this.usersService.updatePreferences(user.id, {
            alertsEnabled: true,
          });
          await ctx.reply(
            `🔔 Alert created: <b>${alert.name}</b>\nI'll notify you about new matching jobs. Manage alerts with /alerts.`,
            { parse_mode: 'HTML' },
          );
          break;
        }

        case 'alert_pause':
        case 'alert_resume': {
          const user = await this.currentUser(ctx);
          const updated = await this.alertsService.setStatus(
            user.id,
            value,
            action === 'alert_pause' ? AlertStatus.PAUSED : AlertStatus.ACTIVE,
          );
          await ctx.answerCbQuery(
            updated
              ? action === 'alert_pause'
                ? '⏸ Alert paused'
                : '▶️ Alert resumed'
              : 'Alert not found',
          );
          break;
        }

        case 'alert_del': {
          const user = await this.currentUser(ctx);
          const deleted = await this.alertsService.deleteAlert(user.id, value);
          await ctx.answerCbQuery(
            deleted ? '🗑 Alert deleted' : 'Alert not found',
          );
          break;
        }

        case 'set_open':
          await ctx.answerCbQuery();
          if (value === 'cat') {
            await ctx.reply('Choose your preferred category:', settingsCategoryKeyboard());
          } else if (value === 'city') {
            await ctx.reply('Choose your preferred city:', cityKeyboard('set_city'));
          } else if (value === 'exp') {
            await ctx.reply('Choose your experience level:', experienceKeyboard('set_exp'));
          }
          break;

        case 'set_cat': {
          const user = await this.currentUser(ctx);
          await this.usersService.updatePreferences(user.id, {
            category: value === 'ANY' ? null : (value as JobCategory),
          });
          await ctx.answerCbQuery('✅ Category updated');
          await this.onSettings(ctx);
          break;
        }

        case 'set_city': {
          const user = await this.currentUser(ctx);
          await this.usersService.updatePreferences(user.id, {
            city: value === 'ALL' ? null : value,
          });
          await ctx.answerCbQuery('✅ City updated');
          await this.onSettings(ctx);
          break;
        }

        case 'set_exp': {
          const user = await this.currentUser(ctx);
          await this.usersService.updatePreferences(user.id, {
            experienceLevel:
              value === 'ANY' ? null : (value as ExperienceLevel),
          });
          await ctx.answerCbQuery('✅ Experience updated');
          await this.onSettings(ctx);
          break;
        }

        case 'set_alerts': {
          const user = await this.currentUser(ctx);
          await this.usersService.updatePreferences(user.id, {
            alertsEnabled: value === 'on',
          });
          await ctx.answerCbQuery(
            value === 'on' ? '🔔 Alerts ON' : '🔕 Alerts OFF',
          );
          await this.onSettings(ctx);
          break;
        }

        case 'set_done':
          await ctx.answerCbQuery('✅ Settings saved');
          break;

        default:
          await ctx.answerCbQuery();
      }
    } catch (error) {
      this.logger.error(
        `Callback ${data} failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      await ctx
        .answerCbQuery('⚠️ Something went wrong, please try again.')
        .catch(() => undefined);
    }
  }
}
