import { createHash } from 'crypto';

/**
 * Normalize a free-text fragment for fingerprinting: lowercase, strip
 * punctuation and common corporate suffixes, collapse whitespace.
 * "Senior Frontend Developer!" and "senior frontend developer" collide.
 */
export function normalizeFragment(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(llc|l\.l\.c|fz-llc|fzc|fze|dmcc|inc|ltd|limited|co|company|group|holding|holdings)\b/g, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Cross-source deduplication fingerprint. The same vacancy posted on
 * LinkedIn, Indeed and NaukriGulf produces the same fingerprint because
 * it only depends on normalized title + company + city — never on the
 * source, URL, or posting date.
 */
export function jobFingerprint(input: {
  title: string;
  company: string;
  city: string;
}): string {
  const parts = [
    normalizeFragment(input.title),
    normalizeFragment(input.company),
    normalizeFragment(input.city),
  ];
  return createHash('sha256').update(parts.join('|')).digest('hex');
}
