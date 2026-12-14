import { jobFingerprint, normalizeFragment } from './fingerprint';

describe('job deduplication fingerprint', () => {
  it('produces the same fingerprint for the same job across sources', () => {
    const fromLinkedIn = jobFingerprint({
      title: 'Frontend Developer',
      company: 'Acme Technologies LLC',
      city: 'Dubai',
    });
    const fromIndeed = jobFingerprint({
      title: 'frontend developer',
      company: 'Acme Technologies',
      city: 'dubai',
    });
    const fromNaukriGulf = jobFingerprint({
      title: 'Frontend Developer!',
      company: 'ACME TECHNOLOGIES L.L.C',
      city: 'Dubai ',
    });
    expect(fromIndeed).toBe(fromLinkedIn);
    expect(fromNaukriGulf).toBe(fromLinkedIn);
  });

  it('differs when title, company or city differ', () => {
    const base = jobFingerprint({
      title: 'Sales Executive',
      company: 'Acme',
      city: 'Dubai',
    });
    expect(
      jobFingerprint({ title: 'Sales Manager', company: 'Acme', city: 'Dubai' }),
    ).not.toBe(base);
    expect(
      jobFingerprint({ title: 'Sales Executive', company: 'Other', city: 'Dubai' }),
    ).not.toBe(base);
    expect(
      jobFingerprint({ title: 'Sales Executive', company: 'Acme', city: 'Sharjah' }),
    ).not.toBe(base);
  });

  it('is a stable 64-char sha256 hex string', () => {
    const fp = jobFingerprint({
      title: 'Call Center Agent',
      company: 'Telecom Co',
      city: 'Abu Dhabi',
    });
    expect(fp).toMatch(/^[a-f0-9]{64}$/);
    expect(
      jobFingerprint({
        title: 'Call Center Agent',
        company: 'Telecom Co',
        city: 'Abu Dhabi',
      }),
    ).toBe(fp);
  });

  it('normalizeFragment strips punctuation, suffixes and extra spaces', () => {
    expect(normalizeFragment('  Acme   Technologies (LLC) ')).toBe(
      'acme technologies',
    );
    expect(normalizeFragment('Front-End Developer')).toBe('front end developer');
  });
});
