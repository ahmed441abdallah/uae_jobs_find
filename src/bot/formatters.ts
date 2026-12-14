import { Job, JobAlert } from '@prisma/client';
import {
  CATEGORY_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  EXPERIENCE_LABELS,
} from '../common/constants';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function relativeDate(date: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - date.getTime();
  const hours = Math.floor(diffMs / 3600000);
  if (hours < 1) return 'just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return date.toISOString().slice(0, 10);
}

const SOURCE_LABELS: Record<Job['source'], string> = {
  LINKEDIN: 'LinkedIn',
  INDEED: 'Indeed',
  NAUKRIGULF: 'NaukriGulf',
  GULFJOBSITES: 'GulfJobSites',
};

/** Render one job as a Telegram HTML card. */
export function formatJobCard(job: Job): string {
  const lines: string[] = [
    `🧑‍💼 <b>${escapeHtml(job.title)}</b>`,
    `🏢 ${escapeHtml(job.company)}`,
    `📍 ${escapeHtml(job.city)}${job.isRemote && job.city !== 'Remote' ? ' (Remote)' : ''}`,
  ];
  if (job.experienceText) {
    lines.push(`🎯 Experience: ${escapeHtml(job.experienceText)}`);
  } else if (job.experienceLevel) {
    lines.push(`🎯 Experience: ${EXPERIENCE_LABELS[job.experienceLevel]}`);
  }
  if (job.employmentType) {
    lines.push(`🕒 ${EMPLOYMENT_TYPE_LABELS[job.employmentType]}`);
  }
  if (job.salaryText) {
    lines.push(`💰 ${escapeHtml(job.salaryText)}`);
  } else if (job.salaryMin || job.salaryMax) {
    const range =
      job.salaryMin && job.salaryMax && job.salaryMin !== job.salaryMax
        ? `AED ${job.salaryMin.toLocaleString()} – ${job.salaryMax.toLocaleString()}`
        : `AED ${(job.salaryMin ?? job.salaryMax ?? 0).toLocaleString()}`;
    lines.push(`💰 ${range} / month`);
  }
  lines.push(`📅 Posted ${relativeDate(job.postedAt)}`);
  lines.push(`🔗 Source: ${SOURCE_LABELS[job.source]}`);
  return lines.join('\n');
}

export function formatJobDetails(job: Job): string {
  const base = formatJobCard(job);
  const description = job.description
    ? `\n\n📝 ${escapeHtml(job.description.slice(0, 1500))}`
    : '\n\n📝 No description provided by the source.';
  return `${base}${description}\n\n👉 <a href="${escapeHtml(job.applyUrl)}">Apply on ${SOURCE_LABELS[job.source]}</a>`;
}

export function formatAlert(alert: JobAlert): string {
  const parts: string[] = [`<b>${escapeHtml(alert.name)}</b>`];
  parts.push(alert.status === 'ACTIVE' ? '🟢 Active' : '⏸ Paused');
  if (alert.category) parts.push(CATEGORY_LABELS[alert.category]);
  parts.push(alert.city ? `📍 ${escapeHtml(alert.city)}` : '📍 All UAE');
  if (alert.experienceLevel) {
    parts.push(`🎯 ${EXPERIENCE_LABELS[alert.experienceLevel]}`);
  }
  if (alert.employmentType) {
    parts.push(`🕒 ${EMPLOYMENT_TYPE_LABELS[alert.employmentType]}`);
  }
  if (alert.minSalary || alert.maxSalary) {
    parts.push(
      `💰 AED ${alert.minSalary?.toLocaleString() ?? '…'} – ${alert.maxSalary?.toLocaleString() ?? '…'}`,
    );
  }
  parts.push(`📅 Last ${alert.postedWithinDays} day(s)`);
  return parts.join('\n');
}
