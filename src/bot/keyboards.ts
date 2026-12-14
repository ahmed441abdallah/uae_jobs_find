import { Job } from '@prisma/client';
import { Markup } from 'telegraf';
import { CATEGORY_LABELS, UAE_CITIES } from '../common/constants';

/**
 * Inline keyboards. Callback data scheme (all < 64 bytes):
 *   cat:<CATEGORY>            start filter flow with a category
 *   city:<City|ALL>           filter: city
 *   exp:<LEVEL|ANY>           filter: experience
 *   type:<TYPE|ANY>           filter: employment type
 *   sal:<min>-<max>|ANY       filter: salary range (AED/month)
 *   days:<1|3|7>              filter: date posted
 *   alertpref:<on|off>        finish flow, optionally create alert
 *   save:<jobId> unsave:<jobId> details:<jobId> alertjob:<jobId>
 *   next:<page>               pagination
 *   alert_pause:<id> alert_resume:<id> alert_del:<id>
 *   set_cat:<CATEGORY> set_city:<City|ALL> set_exp:<LEVEL|ANY>
 *   set_alerts:<on|off> set_done
 */

export function categoryKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback(CATEGORY_LABELS.TECH, 'cat:TECH')],
    [Markup.button.callback(CATEGORY_LABELS.SALES, 'cat:SALES')],
    [
      Markup.button.callback(
        CATEGORY_LABELS.CUSTOMER_SERVICE,
        'cat:CUSTOMER_SERVICE',
      ),
    ],
    [Markup.button.callback(CATEGORY_LABELS.CALL_CENTER, 'cat:CALL_CENTER')],
  ]);
}

export function cityKeyboard(prefix: 'city' | 'set_city' = 'city') {
  const buttons = UAE_CITIES.map((city) =>
    Markup.button.callback(city === 'Remote' ? '🌍 Remote (UAE)' : city, `${prefix}:${city}`),
  );
  const rows: ReturnType<typeof Markup.button.callback>[][] = [];
  for (let i = 0; i < buttons.length; i += 2) {
    rows.push(buttons.slice(i, i + 2));
  }
  rows.push([Markup.button.callback('🇦🇪 All UAE', `${prefix}:ALL`)]);
  return Markup.inlineKeyboard(rows);
}

export function experienceKeyboard(prefix: 'exp' | 'set_exp' = 'exp') {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('Fresher', `${prefix}:FRESHER`),
      Markup.button.callback('1–3 years', `${prefix}:ONE_TO_THREE`),
      Markup.button.callback('3+ years', `${prefix}:THREE_PLUS`),
    ],
    [Markup.button.callback('Any experience', `${prefix}:ANY`)],
  ]);
}

export function employmentTypeKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('Full-time', 'type:FULL_TIME'),
      Markup.button.callback('Part-time', 'type:PART_TIME'),
    ],
    [
      Markup.button.callback('Contract', 'type:CONTRACT'),
      Markup.button.callback('Remote', 'type:REMOTE'),
    ],
    [Markup.button.callback('Any type', 'type:ANY')],
  ]);
}

export function salaryKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('Up to AED 4,000', 'sal:0-4000'),
      Markup.button.callback('AED 4,000 – 8,000', 'sal:4000-8000'),
    ],
    [
      Markup.button.callback('AED 8,000 – 15,000', 'sal:8000-15000'),
      Markup.button.callback('AED 15,000+', 'sal:15000-1000000'),
    ],
    [Markup.button.callback('Any salary', 'sal:ANY')],
  ]);
}

export function postedWithinKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('Last 24 hours', 'days:1'),
      Markup.button.callback('Last 3 days', 'days:3'),
      Markup.button.callback('Last 7 days', 'days:7'),
    ],
  ]);
}

export function alertPreferenceKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🔔 Yes, alert me about new matches', 'alertpref:on')],
    [Markup.button.callback('🔕 No alerts, just show jobs', 'alertpref:off')],
  ]);
}

/** Buttons attached to every job card. */
export function jobCardKeyboard(job: Job) {
  return Markup.inlineKeyboard([
    [
      Markup.button.url('✅ Apply Now', job.applyUrl),
      Markup.button.callback('⭐ Save Job', `save:${job.id}`),
    ],
    [
      Markup.button.callback('ℹ️ More Details', `details:${job.id}`),
      Markup.button.callback('🔔 Create Alert', `alertjob:${job.id}`),
    ],
  ]);
}

export function savedJobKeyboard(job: Job) {
  return Markup.inlineKeyboard([
    [
      Markup.button.url('✅ Apply Now', job.applyUrl),
      Markup.button.callback('🗑 Remove', `unsave:${job.id}`),
    ],
    [Markup.button.callback('ℹ️ More Details', `details:${job.id}`)],
  ]);
}

export function nextJobsKeyboard(nextPage: number) {
  return Markup.inlineKeyboard([
    [Markup.button.callback('➡️ Next Jobs', `next:${nextPage}`)],
  ]);
}

export function alertManagementKeyboard(alertId: string, isActive: boolean) {
  return Markup.inlineKeyboard([
    [
      isActive
        ? Markup.button.callback('⏸ Pause', `alert_pause:${alertId}`)
        : Markup.button.callback('▶️ Resume', `alert_resume:${alertId}`),
      Markup.button.callback('🗑 Delete', `alert_del:${alertId}`),
    ],
  ]);
}

export function settingsKeyboard(alertsEnabled: boolean) {
  return Markup.inlineKeyboard([
    [Markup.button.callback('💼 Change category', 'set_open:cat')],
    [Markup.button.callback('📍 Change city', 'set_open:city')],
    [Markup.button.callback('🎯 Change experience', 'set_open:exp')],
    [
      Markup.button.callback(
        alertsEnabled ? '🔕 Turn alerts OFF' : '🔔 Turn alerts ON',
        `set_alerts:${alertsEnabled ? 'off' : 'on'}`,
      ),
    ],
    [Markup.button.callback('✅ Done', 'set_done')],
  ]);
}

export function settingsCategoryKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback(CATEGORY_LABELS.TECH, 'set_cat:TECH')],
    [Markup.button.callback(CATEGORY_LABELS.SALES, 'set_cat:SALES')],
    [
      Markup.button.callback(
        CATEGORY_LABELS.CUSTOMER_SERVICE,
        'set_cat:CUSTOMER_SERVICE',
      ),
    ],
    [Markup.button.callback(CATEGORY_LABELS.CALL_CENTER, 'set_cat:CALL_CENTER')],
    [Markup.button.callback('All categories', 'set_cat:ANY')],
  ]);
}
