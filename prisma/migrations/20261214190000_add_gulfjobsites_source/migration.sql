-- Add GulfJobSites as a job source.
-- This must stay the ONLY statement in this migration: PostgreSQL
-- restricts ALTER TYPE ... ADD VALUE inside transaction blocks
-- (pre-12 it cannot run in one at all; 12+ allows it, but the new
-- value cannot be used until the transaction commits). Prisma runs
-- each migration in its own transaction, so adding the value here and
-- only using it from application code afterwards is safe on
-- PostgreSQL 12+ (Neon included).
ALTER TYPE "JobSourceName" ADD VALUE 'GULFJOBSITES';
